DELETE FROM messages
WHERE conversation_id IN (
  SELECT c.id FROM conversations c
  WHERE NOT EXISTS (
    SELECT 1 FROM messages m
    WHERE m.conversation_id = c.id AND m.kind IN ('user', 'member')
  )
  AND c.id NOT IN (
    SELECT MAX(c2.id) FROM conversations c2
    WHERE NOT EXISTS (
      SELECT 1 FROM messages m2
      WHERE m2.conversation_id = c2.id AND m2.kind IN ('user', 'member')
    )
    GROUP BY c2.member_id
  )
);
--> statement-breakpoint
DELETE FROM conversations
WHERE NOT EXISTS (
  SELECT 1 FROM messages m
  WHERE m.conversation_id = conversations.id AND m.kind IN ('user', 'member')
)
AND id NOT IN (
  SELECT MAX(c2.id) FROM conversations c2
  WHERE NOT EXISTS (
    SELECT 1 FROM messages m2
    WHERE m2.conversation_id = c2.id AND m2.kind IN ('user', 'member')
  )
  GROUP BY c2.member_id
);
