UPDATE members SET agent_type = 'work', access_type = 'manual'
WHERE kind = 'member' AND name IN ('组长', '工程师') AND endpoint = '' AND model = '' AND command = '';
