import { AppError, notFound } from '../lib/errors.js';
import { USER_COLUMNS } from './users.js';

const MAX_DOCTORS = 5;

/** Who may read whose reports. Only the patient can give this access, and can take it back at any time. */
export function createDoctorService(pool) {
  return {
    // ---------- For patients ----------
    async listDoctors(patientId) {
      const { rows } = await pool.query(
        `SELECT users.id, full_name AS "fullName", email FROM doctor_patients JOIN users ON users.id = doctor_id
          WHERE patient_id = $1 ORDER BY full_name, users.id`,
        [patientId],
      );
      return rows;
    },

    async assign(patientId, email) {
      const { rows } = await pool.query(
        `SELECT id, full_name AS "fullName", email FROM users WHERE lower(email) = $1 AND role = 'doctor'`,
        [email],
      );
      const doctor = rows[0];
      if (!doctor) {
        const message = 'No doctor account uses this email address. Ask your doctor to register first.';
        throw new AppError(404, 'DOCTOR_NOT_FOUND', message, { email: message });
      }
      const current = await this.listDoctors(patientId);
      if (current.length >= MAX_DOCTORS && !current.some(({ id }) => id === doctor.id)) {
        throw new AppError(409, 'TOO_MANY_DOCTORS', `You can add up to ${MAX_DOCTORS} doctors. Remove one first.`);
      }
      await pool.query('INSERT INTO doctor_patients (doctor_id, patient_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [doctor.id, patientId]);
      return doctor;
    },

    async unassign(patientId, doctorId) {
      const { rowCount } = await pool.query('DELETE FROM doctor_patients WHERE patient_id = $1 AND doctor_id = $2', [patientId, doctorId]);
      if (!rowCount) throw notFound('Doctor not found.');
    },

    // ---------- For doctors ----------
    async listPatients(doctorId) {
      const { rows } = await pool.query(
        `SELECT users.id, full_name AS "fullName", unit, target_low AS "targetLow", target_high AS "targetHigh", latest.reading AS "latestReading"
           FROM doctor_patients JOIN users ON users.id = patient_id
           LEFT JOIN LATERAL (
             SELECT json_build_object('date', reading_date, 'slot', slot, 'value', value_mgdl) AS reading
               FROM readings WHERE user_id = users.id ORDER BY reading_date DESC, reading_time DESC LIMIT 1
           ) AS latest ON true
          WHERE doctor_id = $1 ORDER BY full_name, users.id`,
        [doctorId],
      );
      return rows;
    },

    /** A patient who is not assigned to this doctor looks like one that does not exist. */
    async getPatient(doctorId, patientId) {
      const { rows } = await pool.query(
        `SELECT ${USER_COLUMNS} FROM users
          WHERE id = $2 AND EXISTS (SELECT 1 FROM doctor_patients WHERE doctor_id = $1 AND patient_id = $2)`,
        [doctorId, patientId],
      );
      if (!rows[0]) throw notFound('Patient not found.');
      return rows[0];
    },
  };
}
