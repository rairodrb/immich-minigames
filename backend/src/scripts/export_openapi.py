"""Writes the API's OpenAPI schema as JSON - the input for the frontend's generated types
(frontend/src/api/types/schema.d.ts, `npm run gen:api`). Imports the app without starting it, so it
needs no database or Immich.

    uv run python src/scripts/export_openapi.py [OUTPUT_PATH]   # stdout without OUTPUT_PATH
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from main import app  # noqa: E402


def main() -> None:
    schema = json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(schema)
    else:
        sys.stdout.write(schema)


if __name__ == "__main__":
    main()
