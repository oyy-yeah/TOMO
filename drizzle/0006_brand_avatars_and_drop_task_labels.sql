UPDATE members SET description = '发起聊天' WHERE name = '主人' AND description = '定目标 · 拍板'
--> statement-breakpoint
UPDATE members SET role = '聊天', description = '聊天 · 默认首回' WHERE kind = 'secretary' AND description = '调度 · 查漏补缺 · 默认首回'
--> statement-breakpoint
UPDATE members SET description = '工作 agent' WHERE name = '组长' AND description = '执行 · 可派活'
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:deepseek' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('deepseek') OR endpoint LIKE '%api.deepseek.com%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:openai' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('openai','chatgpt') OR endpoint LIKE '%api.openai.com%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:claude' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('claude') OR endpoint LIKE '%api.anthropic.com%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:gemini' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('gemini') OR endpoint LIKE '%generativelanguage.googleapis.com%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:kimi' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('kimi','moonshot') OR endpoint LIKE '%api.moonshot.cn%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:qwen' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('通义千问','通义','qwen') OR endpoint LIKE '%dashscope.aliyuncs.com%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:glm' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('智谱 glm','智谱','glm') OR endpoint LIKE '%open.bigmodel.cn%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:minimax' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('minimax') OR endpoint LIKE '%api.minimaxi.com%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:grok' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('grok') OR endpoint LIKE '%api.x.ai%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:ollama' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('本地 ollama','ollama') OR endpoint LIKE '%localhost%')
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:claude-code' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('claude code'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:codex' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('codex'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:gemini-cli' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('gemini cli'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:trae' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('trae'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:deepseek-harness' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('deepseek harness'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:workbuddy' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('workbuddy'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:claude-desktop' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('claude desktop'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:grok-build' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('grok build'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:opencode' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('opencode'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:openclaw' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('openclaw'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:hermes' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('hermes'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:pi' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('pi'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:minimax-code' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('minimax code'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:kimi-code' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('kimi code'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:antigravity' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('antigravity'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:oh-my-pi' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('oh my pi'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:copilot-cli' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('github copilot cli','copilot'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:codebuddy' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('codebuddy cli','codebuddy'))
--> statement-breakpoint
UPDATE members SET avatar_emoji = 'brand:zcode' WHERE avatar_blob_key = '' AND avatar_emoji IN ('','DS','◎','✳','✦','K','Q','G','M','X','🦙','⬡','T','W','▣','🦞','H','π','A','C','Z','🤖') AND (lower(trim(name)) IN ('zcode'))
