-- Optional task description: free multi-line operator text. NULL means no description. The text is
-- never copied into audit_logs (same as the application memo), and the list endpoint does not read it.
ALTER TABLE tasks
  ADD COLUMN description text CHECK (description IS NULL OR char_length(description) <= 2000);
