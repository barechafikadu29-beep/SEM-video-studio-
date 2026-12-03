# LibreOffice DOCX fixture provenance

- Fixture: `libreoffice-two-section`
- Origin: generated with python-docx, then opened and round-tripped through LibreOffice Writer's DOCX filter.
- Package reduction: unrelated package parts and unused even-page header/footer references were removed; the document XML, OPC relationships, content types, and eight referenced header/footer parts were retained.
- Expected decoded size: 6,503 bytes.
- SHA-256: `208fc9ba2ca2e203af1ea35c524284d664ee6ac32d2fc43a2976ab3f4446d0cf`
- Content coverage: two sections; default and first-page header/footer references; a header table; English, Afaan Oromoo and Amharic lesson text in the document body; section-specific header/footer content.
- Storage: base64 is split into six text chunks to keep repository fixtures reviewable. The test concatenates the chunks, verifies the byte length and SHA-256, then sends the reconstructed DOCX through the isolated header/footer worker proof-of-concept.

This is a real office-suite round-trip fixture with package pruning for focused parser coverage. It is not a broad compatibility corpus and does not replace tests against varied teacher-authored Word files. No student data or confidential school material is included.
