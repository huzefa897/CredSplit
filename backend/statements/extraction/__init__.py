"""Statement extraction: pure Python, no Django.

PARSER_VERSION is stored on every statement, so a statement says which parser read it. Bump it
whenever a parser or check change could read a statement differently."""

PARSER_VERSION = "1"
