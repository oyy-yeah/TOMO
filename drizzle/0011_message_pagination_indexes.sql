CREATE INDEX IF NOT EXISTS messages_conversation_id_idx ON messages (conversation_id, id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_room_id_idx ON messages (room_id, id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_created_at_idx ON messages (created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS conversations_member_updated_idx ON conversations (member_id, updated_at);
