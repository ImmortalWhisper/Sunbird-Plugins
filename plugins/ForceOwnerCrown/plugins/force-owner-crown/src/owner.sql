-- Read only the server and owner IDs. Gateway updates take priority over this snapshot.
SELECT k, COALESCE(
    json_extract(CAST(v AS TEXT), '$.properties.owner_id'),
    json_extract(CAST(v AS TEXT), '$.owner_id')
)
FROM guilds
WHERE json_valid(CAST(v AS TEXT))
