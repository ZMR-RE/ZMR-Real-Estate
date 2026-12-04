#!/usr/bin/env python3 -I
"""Run-text hash for a migration: the text a Composio SQL run executes. Rule (Pooja, ZMRRE-109 f):
split on lines that are exactly '-- @@', drop whole lines that start with '--' (column 0 or indented), strip each chunk,
drop empty chunks, join with '\\n', add a trailing '\\n'. Prints chunk count and sha256; --text prints the text.
A migration must keep every '--' line at column 0 or outside do-blocks' bodies would be ambiguous; this script drops both."""
import hashlib, re, sys
t = open(sys.argv[1]).read()
chunks = ['\n'.join(l for l in p.split('\n') if not l.strip().startswith('--')).strip() for p in re.split(r'\n-- @@\n', t)]
chunks = [c for c in chunks if c]
s = '\n'.join(chunks) + '\n'
if '--text' in sys.argv: sys.stdout.write(s)
else: print(len(chunks), 'chunks', hashlib.sha256(s.encode()).hexdigest())
