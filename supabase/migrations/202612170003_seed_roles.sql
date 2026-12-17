-- Seed System Role Categories & 16 Unique Malayalam Roles (supports 4-15 players)

INSERT INTO public.role_categories (id, room_id, name_ml, name_en, slug, is_system) VALUES
  ('11111111-1111-1111-1111-111111111101', NULL, 'അടിസ്ഥാന വിഭാഗം', 'Core Roles', 'core', true),
  ('11111111-1111-1111-1111-111111111102', NULL, 'രാജകീയ വിഭാഗം', 'Royal Court', 'royal', true),
  ('11111111-1111-1111-1111-111111111103', NULL, 'സുരക്ഷാ വിഭാഗം', 'Security & Guard', 'security', true),
  ('11111111-1111-1111-1111-111111111104', NULL, 'സാമൂഹിക വിഭാഗം', 'Town & Society', 'social', true)
ON CONFLICT DO NOTHING;

INSERT INTO public.role_library (room_id, category_id, name_ml, name_en, default_points, is_mandatory, is_police, is_thief, slug) VALUES
  -- Core Mandatory
  (NULL, '11111111-1111-1111-1111-111111111101', 'പോലീസ്', 'Police', 100, true, true, false, 'police'),
  (NULL, '11111111-1111-1111-1111-111111111101', 'കള്ളൻ', 'Thief', 0, true, false, true, 'thief'),
  -- Royal Category
  (NULL, '11111111-1111-1111-1111-111111111102', 'രാജാവ്', 'King', 2000, false, false, false, 'raja'),
  (NULL, '11111111-1111-1111-1111-111111111102', 'രാജ്ഞി', 'Queen', 1500, false, false, false, 'rajni'),
  (NULL, '11111111-1111-1111-1111-111111111102', 'മന്ത്രി', 'Minister', 1000, false, false, false, 'manthri'),
  (NULL, '11111111-1111-1111-1111-111111111102', 'രാജകുമാരൻ', 'Prince', 800, false, false, false, 'rajakumaran'),
  (NULL, '11111111-1111-1111-1111-111111111102', 'രാജകുമാരി', 'Princess', 800, false, false, false, 'rajakumari'),
  -- Security Category
  (NULL, '11111111-1111-1111-1111-111111111103', 'സൈനികൻ', 'Soldier', 500, false, false, false, 'sainikan'),
  (NULL, '11111111-1111-1111-1111-111111111103', 'കാവൽക്കാരൻ', 'Watchman', 400, false, false, false, 'kavalakaran'),
  (NULL, '11111111-1111-1111-1111-111111111103', 'ജാസൂസ്', 'Spy', 600, false, false, false, 'jasoos'),
  (NULL, '11111111-1111-1111-1111-111111111103', 'സേനാപതി', 'Commander', 700, false, false, false, 'senapathi'),
  -- Social Category
  (NULL, '11111111-1111-1111-1111-111111111104', 'അധ്യാപകൻ', 'Teacher', 350, false, false, false, 'adhyapakan'),
  (NULL, '11111111-1111-1111-1111-111111111104', 'വ്യാപാരി', 'Merchant', 300, false, false, false, 'vyapari'),
  (NULL, '11111111-1111-1111-1111-111111111104', 'കർഷകൻ', 'Farmer', 250, false, false, false, 'karshakan'),
  (NULL, '11111111-1111-1111-1111-111111111104', 'വൈദ്യൻ', 'Physician', 450, false, false, false, 'vaidyan'),
  (NULL, '11111111-1111-1111-1111-111111111104', 'കവി', 'Poet', 300, false, false, false, 'kavi')
ON CONFLICT DO NOTHING;
