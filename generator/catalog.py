"""Static catalogue: departments, extensions, users and naming vocabularies."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ExtProfile:
    median_kb: float
    sigma: float
    entropy_lo: float
    entropy_hi: float


TEXT = (4.0, 5.5)
OFFICE = (6.0, 7.2)
MEDIA = (7.6, 7.95)


def _p(median_kb: float, sigma: float, band: tuple[float, float]) -> ExtProfile:
    return ExtProfile(median_kb, sigma, band[0], band[1])


EXTENSIONS: dict[str, ExtProfile] = {
    "xlsx": _p(120, 0.9, OFFICE),
    "pdf": _p(600, 0.9, OFFICE),
    "docx": _p(120, 0.8, OFFICE),
    "pptx": _p(2800, 0.9, OFFICE),
    "csv": _p(60, 1.2, TEXT),
    "ts": _p(6, 0.8, TEXT),
    "tsx": _p(8, 0.8, TEXT),
    "py": _p(5, 0.8, TEXT),
    "md": _p(4, 0.9, TEXT),
    "json": _p(3, 1.1, TEXT),
    "yaml": _p(2, 0.7, TEXT),
    "sql": _p(10, 1.0, TEXT),
    "sh": _p(2, 0.6, TEXT),
    "log": _p(200, 1.2, TEXT),
    "txt": _p(6, 1.0, TEXT),
    "eml": _p(40, 0.9, TEXT),
    "png": _p(180, 1.0, MEDIA),
    "jpg": _p(1400, 0.8, MEDIA),
    "svg": _p(12, 0.8, TEXT),
    "psd": _p(6000, 0.7, OFFICE),
    "mp4": _p(12000, 0.8, MEDIA),
    "zip": _p(3000, 1.0, MEDIA),
    "gz": _p(5000, 1.0, MEDIA),
}


@dataclass(frozen=True)
class Department:
    name: str
    weight: float
    seed_dirs: tuple[str, ...]
    exts: dict[str, float]
    vocab: tuple[str, ...]
    max_depth: int = 5


DEPARTMENTS: tuple[Department, ...] = (
    Department(
        "finance",
        0.15,
        (
            "ledgers",
            "invoices/2025/Q1",
            "invoices/2025/Q2",
            "invoices/2025/Q3",
            "invoices/2025/Q4",
            "payroll",
            "budgets",
            "audit",
        ),
        {"xlsx": 0.36, "pdf": 0.3, "docx": 0.12, "csv": 0.22},
        (
            "vendors",
            "reconciliations",
            "archive",
            "accruals",
            "tax",
            "expenses",
            "jan",
            "feb",
            "mar",
            "apr",
            "may",
            "jun",
            "jul",
            "aug",
            "sep",
            "oct",
            "nov",
            "dec",
            "emea",
            "apac",
            "na",
            "board",
            "forecast",
            "statements",
            "receipts",
            "approved",
        ),
        6,
    ),
    Department(
        "hr",
        0.07,
        ("contracts", "reviews", "onboarding", "benefits", "policies"),
        {"docx": 0.42, "pdf": 0.4, "xlsx": 0.12, "png": 0.06},
        (
            "2024",
            "2025",
            "engineering",
            "sales",
            "ops",
            "leadership",
            "interns",
            "templates",
            "signed",
            "pending",
            "archive",
            "relocation",
            "visa",
        ),
    ),
    Department(
        "engineering",
        0.36,
        (),
        {
            "ts": 0.26,
            "tsx": 0.12,
            "py": 0.18,
            "md": 0.08,
            "json": 0.1,
            "yaml": 0.05,
            "png": 0.08,
            "svg": 0.06,
            "sh": 0.03,
            "sql": 0.04,
        },
        (
            "core",
            "utils",
            "api",
            "models",
            "services",
            "handlers",
            "components",
            "hooks",
            "fixtures",
            "e2e",
            "unit",
            "integration",
            "icons",
            "images",
            "guides",
            "adr",
            "internal",
            "legacy",
            "v2",
            "schema",
            "workers",
            "auth",
            "billing",
            "search",
            "ingest",
            "render",
            "storage",
            "config",
            "migrations",
            "parsers",
        ),
        6,
    ),
    Department(
        "sales",
        0.1,
        ("decks", "crm-exports", "proposals", "contracts"),
        {"pptx": 0.3, "csv": 0.22, "pdf": 0.22, "docx": 0.16, "xlsx": 0.1},
        (
            "enterprise",
            "smb",
            "emea",
            "apac",
            "na",
            "q1",
            "q2",
            "q3",
            "q4",
            "won",
            "lost",
            "pipeline",
            "partners",
            "renewals",
            "archive",
        ),
    ),
    Department(
        "legal",
        0.05,
        ("ndas", "litigation", "compliance", "ip"),
        {"pdf": 0.55, "docx": 0.4, "eml": 0.05},
        ("2024", "2025", "vendors", "customers", "patents", "gdpr", "soc2", "signed", "drafts"),
    ),
    Department(
        "marketing",
        0.09,
        ("campaigns", "brand", "web", "events"),
        {
            "psd": 0.08,
            "mp4": 0.04,
            "png": 0.32,
            "jpg": 0.22,
            "pptx": 0.08,
            "docx": 0.14,
            "svg": 0.12,
        },
        (
            "spring-launch",
            "summer-2025",
            "rebrand",
            "social",
            "video",
            "print",
            "logos",
            "photography",
            "webinars",
            "summit",
            "assets",
            "final",
            "drafts",
        ),
    ),
    Department(
        "shared",
        0.1,
        ("templates", "scans", "meeting-notes", "all-hands"),
        {"pdf": 0.4, "docx": 0.25, "xlsx": 0.1, "pptx": 0.08, "jpg": 0.12, "txt": 0.05},
        ("2024", "2025", "office", "facilities", "misc", "printer", "team", "archive"),
    ),
    Department(
        "it",
        0.08,
        ("backups", "scripts", "logs", "inventory"),
        {
            "log": 0.35,
            "sh": 0.15,
            "py": 0.1,
            "yaml": 0.1,
            "gz": 0.05,
            "zip": 0.06,
            "csv": 0.1,
            "txt": 0.05,
        },
        (
            "servers",
            "laptops",
            "network",
            "daily",
            "weekly",
            "nightly",
            "vpn",
            "dns",
            "mail",
            "archive",
            "ansible",
            "terraform",
        ),
    ),
)

REPO_NAMES = (
    "atlas-api",
    "ledger-web",
    "harbor",
    "orbit-ingest",
    "beacon-ui",
    "quartz-search",
    "relay-workers",
    "tundra-infra",
)
REPO_SECTIONS = ("src", "tests", "docs", "assets")
SECTION_EXTS: dict[str, dict[str, float]] = {
    "src": {"ts": 0.38, "tsx": 0.2, "py": 0.25, "json": 0.07, "sql": 0.05, "yaml": 0.05},
    "tests": {"ts": 0.45, "py": 0.35, "json": 0.2},
    "docs": {"md": 0.75, "png": 0.15, "svg": 0.1},
    "assets": {"png": 0.5, "svg": 0.35, "jpg": 0.15},
}

FILE_WORDS = (
    "report",
    "summary",
    "draft",
    "final",
    "notes",
    "plan",
    "review",
    "budget",
    "invoice",
    "statement",
    "export",
    "contract",
    "memo",
    "roadmap",
    "agenda",
    "proposal",
    "brief",
    "model",
    "index",
    "handler",
    "service",
    "client",
    "schema",
    "utils",
    "config",
    "spec",
    "readme",
    "diagram",
    "photo",
    "scan",
    "release",
    "backup",
    "audit",
    "policy",
    "checklist",
    "template",
    "forecast",
)


@dataclass(frozen=True)
class User:
    name: str
    department: str
    kind: str = "human"


USERS: tuple[User, ...] = (
    User("priya.n", "finance"),
    User("dana.k", "finance"),
    User("omar.h", "finance"),
    User("lucia.f", "finance"),
    User("grace.o", "hr"),
    User("tomas.r", "hr"),
    User("marcus.l", "engineering"),
    User("aiko.s", "engineering"),
    User("ben.w", "engineering"),
    User("chen.y", "engineering"),
    User("ravi.p", "engineering"),
    User("sofia.m", "engineering"),
    User("kwame.a", "engineering"),
    User("elena.v", "sales"),
    User("jake.t", "sales"),
    User("nadia.b", "sales"),
    User("hugo.d", "legal"),
    User("mei.l", "legal"),
    User("ines.c", "marketing"),
    User("theo.g", "marketing"),
    User("zara.q", "marketing"),
    User("sam.j", "shared"),
    User("noor.e", "shared"),
    User("felix.k", "it"),
    User("ana.r", "it"),
    User("svc-backup", "it", "service"),
    User("svc-ci", "engineering", "service"),
    User("svc-scanner", "shared", "service"),
)


PROCESS_BY_EXT: dict[str, str] = {
    "xlsx": "EXCEL.EXE",
    "csv": "EXCEL.EXE",
    "docx": "WINWORD.EXE",
    "pptx": "POWERPNT.EXE",
    "pdf": "Acrobat.exe",
    "eml": "OUTLOOK.EXE",
    "psd": "Photoshop.exe",
    "mp4": "Premiere.exe",
    "png": "Figma.exe",
    "jpg": "Figma.exe",
    "svg": "Figma.exe",
    "ts": "Code.exe",
    "tsx": "Code.exe",
    "py": "Code.exe",
    "md": "Code.exe",
    "json": "Code.exe",
    "yaml": "Code.exe",
    "sql": "DataGrip.exe",
    "sh": "bash",
    "log": "rsyslogd",
    "txt": "notepad.exe",
    "zip": "7zFM.exe",
    "gz": "tar",
}
