-- Catalogs the store shows at /catalogos, created in the panel with a cover image. Each one is a PDF uploaded there:
-- the PDF is turned into one image per page (and a thumbnail), shown one under another, and it is the file offered for
-- download.
CREATE TABLE catalog_book (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text NOT NULL,
  short text NOT NULL,
  summary text NOT NULL,
  position integer NOT NULL,
  -- page height divided by page width, from the PDF; null until a PDF is uploaded
  ratio numeric(6,4) CHECK (ratio > 0.2 AND ratio < 5),
  pdf_object_key text,
  pdf_bytes bigint,
  -- the image shown as the book's cover on the shelf
  cover_key text,
  -- turning an uploaded PDF into pages: the store keeps showing the previous pages meanwhile
  processing text NOT NULL DEFAULT 'ready' CHECK (processing IN ('ready', 'processing', 'failed')),
  processing_key text,
  processing_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE catalog_book_page (
  id uuid PRIMARY KEY,
  slug text NOT NULL REFERENCES catalog_book(slug) ON DELETE CASCADE,
  position integer NOT NULL,
  image_key text NOT NULL,
  thumb_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (slug, position)
);
