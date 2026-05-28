ALTER TABLE children ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT NULL;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'app-bhb28fhqaght_avatars_images',
  'app-bhb28fhqaght_avatars_images',
  true,
  1048576,
  ARRAY['image/jpeg','image/png','image/webp','image/gif']
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'avatars_public_read' AND tablename = 'objects') THEN
    CREATE POLICY "avatars_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'app-bhb28fhqaght_avatars_images');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'avatars_public_insert' AND tablename = 'objects') THEN
    CREATE POLICY "avatars_public_insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'app-bhb28fhqaght_avatars_images');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'avatars_public_update' AND tablename = 'objects') THEN
    CREATE POLICY "avatars_public_update" ON storage.objects FOR UPDATE USING (bucket_id = 'app-bhb28fhqaght_avatars_images');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'avatars_public_delete' AND tablename = 'objects') THEN
    CREATE POLICY "avatars_public_delete" ON storage.objects FOR DELETE USING (bucket_id = 'app-bhb28fhqaght_avatars_images');
  END IF;
END $$;