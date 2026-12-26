DELETE FROM folders WHERE name IN ('国外 AI', '国内 AI', '本地') AND id NOT IN (SELECT folder_id FROM members WHERE folder_id IS NOT NULL);
