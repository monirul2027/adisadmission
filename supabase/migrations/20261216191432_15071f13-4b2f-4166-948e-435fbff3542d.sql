ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS admission_date date;

UPDATE public.applications
SET admission_date = (created_at AT TIME ZONE 'Asia/Kolkata')::date
WHERE admission_date IS NULL;

ALTER TABLE public.applications
  ALTER COLUMN admission_date SET DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date);
ALTER TABLE public.applications
  ALTER COLUMN admission_date SET NOT NULL;

CREATE OR REPLACE FUNCTION public.set_admission_date()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Trusted callers (service role / SQL Editor) may supply a date; everyone else gets today's India date.
    IF (auth.role() = 'service_role' OR auth.uid() IS NULL) AND NEW.admission_date IS NOT NULL THEN
      RETURN NEW;
    END IF;
    NEW.admission_date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
    RETURN NEW;
  END IF;

  -- UPDATE: the admission date is permanent for app users.
  IF auth.role() = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  NEW.admission_date := OLD.admission_date;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_admission_date() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_set_admission_date_ins ON public.applications;
CREATE TRIGGER trg_set_admission_date_ins
  BEFORE INSERT ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.set_admission_date();

DROP TRIGGER IF EXISTS trg_lock_admission_date_upd ON public.applications;
CREATE TRIGGER trg_lock_admission_date_upd
  BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.set_admission_date();