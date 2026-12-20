from __future__ import annotations

import base64
from typing import Any

import numpy as np

from api.schema.queries import decode_cursor, encode_cursor


def test_snapshots_are_ordered_and_flag_clean(gql) -> None:  # noqa: ANN001
    snaps = gql("{ snapshots { id day takenAt fileCount isClean encryptedCount } }")["snapshots"]
    assert [s["day"] for s in snaps] == list(range(1, 31))
    assert all(s["isClean"] for s in snaps[:18])
    assert not any(s["isClean"] for s in snaps[18:])


def test_snapshot_by_id(gql) -> None:  # noqa: ANN001
    assert gql('{ snapshot(id: "5") { day } }')["snapshot"]["day"] == 5
    assert gql('{ snapshot(id: "99") { day } }')["snapshot"] is None


def test_dataset_info(gql) -> None:  # noqa: ANN001
    info = gql("{ datasetInfo { fileCount nodeCount snapshotCount seed } }")["datasetInfo"]
    assert info["fileCount"] == 2500
    assert info["snapshotCount"] == 30
    assert info["seed"] == 11


def test_anomalies_spike_on_attack_day(gql, truth) -> None:  # noqa: ANN001
    rows = gql(
        "{ anomalies { snapshot { day } changedCount encryptedCount newlyEncryptedCount "
        "avgEntropy entropyDelta } }"
    )["anomalies"]
    assert len(rows) == 30
    attack = truth["first_seen"]
    assert rows[attack - 2]["encryptedCount"] == 0
    assert rows[attack - 1]["encryptedCount"] > 0
    assert rows[0]["entropyDelta"] == 0
    peak = max(rows, key=lambda r: r["newlyEncryptedCount"])
    assert peak["snapshot"]["day"] > attack
    assert rows[-1]["avgEntropy"] > rows[0]["avgEntropy"] + 1


def _decode(b64: str, dtype: str) -> np.ndarray:
    return np.frombuffer(base64.b64decode(b64), dtype=dtype)


def test_tree_structure_is_consistent(gql) -> None:  # noqa: ANN001
    s = gql("{ treeStructure { count paths parent isDir users } }")["treeStructure"]
    parent = _decode(s["parent"], "<i4")
    is_dir = _decode(s["isDir"], "u1")
    assert len(parent) == len(is_dir) == len(s["paths"]) == s["count"]
    assert parent[0] == -1 and s["paths"][0] == "/"
    assert np.all(parent[1:] < np.arange(1, s["count"]))
    assert np.all(is_dir[parent[1:]] == 1)
    assert "dana.k" in s["users"]


def test_tree_blob_columns(gql, truth) -> None:  # noqa: ANN001
    query = (
        "query($id: ID!) { tree(snapshotId: $id) { snapshotId count size entropy status "
        "modifiedAt modifiedBy } }"
    )
    clean = gql(query, id="1")["tree"]
    infected = gql(query, id="30")["tree"]
    n = clean["count"]
    for blob in (clean, infected):
        assert len(_decode(blob["size"], "<f4")) == n
        assert len(_decode(blob["entropy"], "u1")) == n
        assert len(_decode(blob["status"], "u1")) == n
        assert len(_decode(blob["modifiedAt"], "<u4")) == n
        assert len(_decode(blob["modifiedBy"], "u1")) == n
    assert not np.any(_decode(clean["status"], "u1") == 4)
    st = _decode(infected["status"], "u1")
    ent = _decode(infected["entropy"], "u1") / 32
    assert np.all(ent[st == 4] >= 7.85)
    assert st[truth["pz"]] == 4


def test_tree_unknown_snapshot_errors(gql_error) -> None:  # noqa: ANN001
    assert "Unknown snapshot" in gql_error('{ tree(snapshotId: "77") { count } }')
    assert "Invalid snapshot" in gql_error('{ tree(snapshotId: "abc") { count } }')


def test_patient_zero_detected_from_data(gql, truth) -> None:  # noqa: ANN001
    pz = gql(
        "{ patientZero { file { nodeId path status modifiedBy modifiedAt } actor process "
        "infectedAt firstSeenSnapshot { id } spread { snapshot { day } newlyInfectedFolders "
        "newlyInfectedCount infectedCount infectedBytes } } }"
    )["patientZero"]
    assert pz["file"]["nodeId"] == truth["pz"]
    assert pz["file"]["path"] == truth["path"] + ".locked"
    assert pz["file"]["status"] == "ENCRYPTED"
    assert pz["actor"] == truth["actor"]
    assert pz["process"] == truth["process"]
    assert pz["firstSeenSnapshot"]["id"] == str(truth["first_seen"])
    assert pz["infectedAt"].startswith("2026-11-30T04:12:07")
    spread = pz["spread"]
    assert spread[0]["snapshot"]["day"] == truth["first_seen"]
    counts = [s["infectedCount"] for s in spread]
    assert counts == sorted(counts)
    assert spread[0]["newlyInfectedFolders"]
    assert all(s["infectedBytes"] > 0 for s in spread)


def test_last_clean_snapshot(gql, truth) -> None:  # noqa: ANN001
    snap = gql("{ lastCleanSnapshot { id isClean } }")["lastCleanSnapshot"]
    assert snap == {"id": str(truth["first_seen"] - 1), "isClean": True}


RESTORE = """
query($id: ID!) {
  restorePreview(snapshotId: $id) {
    snapshot { id } isClean isRecommended filesRecovered bytesRecovered legitChangesLost
    infectedRemaining reasoning
    legitChangesLostSample { path status modifiedBy modifiedAt }
  }
}
"""


def test_restore_preview_recommended(gql, truth) -> None:  # noqa: ANN001
    r: dict[str, Any] = gql(RESTORE, id=str(truth["first_seen"] - 1))["restorePreview"]
    assert r["isClean"] and r["isRecommended"]
    assert r["infectedRemaining"] == 0
    assert r["filesRecovered"] > 1000
    assert r["bytesRecovered"] > 0
    assert r["legitChangesLost"] > 0
    assert 0 < len(r["legitChangesLostSample"]) <= 20
    assert all(f["status"] != "ENCRYPTED" for f in r["legitChangesLostSample"])
    assert any("last snapshot with no encrypted files" in s for s in r["reasoning"])
    assert all(s.endswith(".") for s in r["reasoning"])


def test_restore_preview_infected_snapshot_warns(gql, truth) -> None:  # noqa: ANN001
    r = gql(RESTORE, id=str(truth["first_seen"] + 2))["restorePreview"]
    assert not r["isClean"] and not r["isRecommended"]
    assert r["infectedRemaining"] > 0
    assert r["reasoning"][0].startswith("Warning:")


def test_restore_preview_earlier_clean_loses_more(gql, truth) -> None:  # noqa: ANN001
    best = gql(RESTORE, id=str(truth["first_seen"] - 1))["restorePreview"]
    early = gql(RESTORE, id="5")["restorePreview"]
    assert early["isClean"] and not early["isRecommended"]
    assert early["legitChangesLost"] > best["legitChangesLost"]


DIFF = """
query($a: ID!, $b: ID!, $status: FileStatus, $first: Int, $after: String) {
  diff(fromId: $a, toId: $b) {
    added modified deleted encrypted
    files(status: $status, first: $first, after: $after) {
      totalCount
      edges { cursor node { nodeId path status } }
      pageInfo { hasNextPage endCursor }
    }
  }
}
"""


def test_diff_counts_and_pagination(gql) -> None:  # noqa: ANN001
    d = gql(DIFF, a="10", b="25", first=40)["diff"]
    total = d["added"] + d["modified"] + d["deleted"] + d["encrypted"]
    assert d["files"]["totalCount"] == total
    assert d["encrypted"] > 0
    seen: list[int] = []
    after = None
    while True:
        page = gql(DIFF, a="10", b="25", first=400, after=after)["diff"]["files"]
        seen.extend(e["node"]["nodeId"] for e in page["edges"])
        if not page["pageInfo"]["hasNextPage"]:
            break
        after = page["pageInfo"]["endCursor"]
    assert len(seen) == total == len(set(seen))
    assert seen == sorted(seen)


def test_diff_status_filter(gql) -> None:  # noqa: ANN001
    d = gql(DIFF, a="2", b="12", status="ADDED", first=500)["diff"]
    assert d["files"]["totalCount"] == d["added"]
    assert all(e["node"]["status"] == "ADDED" for e in d["files"]["edges"])
    enc = gql(DIFF, a="2", b="12", status="ENCRYPTED")["diff"]
    assert enc["encrypted"] == 0 and enc["files"]["edges"] == []


def test_diff_deleted_files_reported(gql) -> None:  # noqa: ANN001
    d = gql(DIFF, a="2", b="15", status="DELETED", first=10)["diff"]
    assert d["deleted"] > 0
    assert all(e["node"]["status"] == "DELETED" for e in d["files"]["edges"])


def test_diff_same_snapshot_is_empty(gql) -> None:  # noqa: ANN001
    d = gql(DIFF, a="7", b="7")["diff"]
    assert (d["added"], d["modified"], d["deleted"], d["encrypted"]) == (0, 0, 0, 0)


def test_cursor_roundtrip_and_invalid(gql_error) -> None:  # noqa: ANN001
    assert decode_cursor(encode_cursor(42)) == 42
    msg = gql_error('{ diff(fromId: "1", toId: "2") { files(after: "bm9wZQ==") { totalCount } } }')
    assert "Invalid cursor" in msg


def test_case_summary(gql, truth) -> None:  # noqa: ANN001
    q = (
        "query($id: ID!) { caseSummary(snapshotId: $id) { filesAffected bytesEncrypted "
        "foldersInfected foldersTotal hoursSinceFirstInfection verdict "
        "departments { name fileCount encryptedCount } } }"
    )
    calm = gql(q, id="3")["caseSummary"]
    assert calm["filesAffected"] == 0
    assert calm["hoursSinceFirstInfection"] is None
    assert calm["verdict"].startswith("No encryption")
    late = gql(q, id="30")["caseSummary"]
    assert late["filesAffected"] == sum(d["encryptedCount"] for d in late["departments"])
    assert "Active outbreak" in late["verdict"]
    assert late["hoursSinceFirstInfection"] > 24 * 10
    assert 0 < late["foldersInfected"] <= late["foldersTotal"]
