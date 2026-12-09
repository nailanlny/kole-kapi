# Postman Collection v2.1 schema

`postman-collection-v2.1.json` is the unmodified official JSON Schema (draft-04), retrieved on 2026-09-16 from:

https://schema.getpostman.com/json/collection/v2.1.0/collection.json

The application validates uploads with Ajv (draft-04). The validator never strips or rewrites collection properties.

Only v2.1 exports are supported for now. Files are capped at 2 MiB and JSON nesting at 64 levels. Documents are stored and downloaded as text (a leading UTF-8 BOM is removed). Scripts and request URLs inside a collection are never executed.
