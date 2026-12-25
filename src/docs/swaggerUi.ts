/**
 * Genera el HTML interactivo de Swagger UI apuntando al contrato `/api/v1/openapi.json`.
 */
export function renderSwaggerUiHtml(specUrl = "/api/v1/openapi.json"): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>StockAgent API · Documentación OpenAPI</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: ${JSON.stringify(specUrl)},
      dom_id: '#swagger-ui',
      persistAuthorization: true
    });
  </script>
</body>
</html>`;
}
