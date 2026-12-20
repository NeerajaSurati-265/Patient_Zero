"""Write the GraphQL SDL to web/schema.graphql so codegen works offline."""

from __future__ import annotations

import sys
from pathlib import Path

from api.schema import schema

OUT = Path(__file__).resolve().parent.parent / "web" / "schema.graphql"


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(schema.as_str() + "\n")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
