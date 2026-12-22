# Future Integrations Boundary

This package is intentionally reserved as a clean boundary for future external capabilities:

- Web-search powered destination and hotel recommendations
- Agentic AI trip planning / optimization assistants

Keep external API clients, prompt templates, and tool adapters inside this directory,
and have them call existing `app/services/` and `app/repositories/` rather than accessing
MongoDB or HTTP routes directly.
