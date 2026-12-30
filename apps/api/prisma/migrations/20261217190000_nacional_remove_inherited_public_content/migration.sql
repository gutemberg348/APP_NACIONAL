-- Keep references from memberships and orders to the plan shipped by the old template.
UPDATE "Plan"
SET "active" = false
WHERE "id" = '8f439fb5-e155-42c5-8872-d62ec9d70836'
  AND "name" = 'Sócio Esporte';

-- Unpublish the three original articles, while retaining their records and revisions.
UPDATE "NewsArticle"
SET "publishedAt" = NULL, "updatedAt" = CURRENT_TIMESTAMP, "version" = "version" + 1
WHERE "tenantSlug" = 'nacional-patos'
  AND "publishedAt" IS NOT NULL
  AND ("id", "title") IN (
    ('f83606a4-9440-4968-8592-8bd68c70a061', 'O Esporte também está no seu celular'),
    ('ce4433a0-8958-41b4-8c79-c90244756891', 'Acompanhe a agenda do Esporte'),
    ('4ce65942-7ef5-475c-853d-ec234c35737e', 'As cores do Esporte na loja do clube')
  );
