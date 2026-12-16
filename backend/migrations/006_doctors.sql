ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'doctor'));

-- A patient assigns a doctor, who can then read (never change) that patient's reports.
CREATE TABLE doctor_patients (
  doctor_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (doctor_id, patient_id),
  CHECK (doctor_id <> patient_id)
);
CREATE INDEX doctor_patients_patient_id ON doctor_patients (patient_id);
