"""Exercise the native plugin's guild snapshot against a synthetic Phoenix cache."""
import json
import sqlite3
import unittest
from pathlib import Path

SQL = (Path(__file__).resolve().parents[1] /
       "plugins/force-owner-crown/src/owner.sql").read_text(encoding="utf-8")


class OwnerTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("CREATE TABLE guilds (k TEXT PRIMARY KEY, v BLOB)")
        self.guild(123, {"properties": {"owner_id": "1220000000000000031"}})
        self.guild(456, {"owner_id": 1320000000000000063})

    def guild(self, guild, data):
        self.db.execute("INSERT OR REPLACE INTO guilds VALUES (?, ?)",
                        (f"{guild:020}", json.dumps(data).encode()))

    def snapshot(self):
        return {int(guild): owner for guild, owner in self.db.execute(SQL)}

    def test_both_schemas_preserve_snowflakes(self):
        self.assertEqual(self.snapshot(), {123: "1220000000000000031",
                                           456: 1320000000000000063})

    def test_transfer_and_departure(self):
        self.guild(456, {"owner_id": "222"})
        self.db.execute("DELETE FROM guilds WHERE k=?", (f"{123:020}",))
        self.assertEqual(self.snapshot(), {456: "222"})

    def test_prefer_nested_owner(self):
        self.guild(123, {"owner_id": "1", "properties": {"owner_id": "2"}})
        self.assertEqual(self.snapshot()[123], "2")

    def test_invalid_and_partial_rows(self):
        self.db.execute("INSERT INTO guilds VALUES (?, ?)", ("999", b"invalid"))
        self.guild(456, {})
        self.assertNotIn(999, self.snapshot())
        self.assertIsNone(self.snapshot()[456])
        self.assertEqual(self.snapshot()[123], "1220000000000000031")

    def test_read_only(self):
        self.db.execute("PRAGMA query_only = ON")
        self.assertEqual(len(self.snapshot()), 2)


if __name__ == "__main__":
    unittest.main()
