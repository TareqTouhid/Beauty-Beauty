// Salon registration and business verification rules. Pure, no I/O: the server and the static demo share it.
export const BUSINESS_TYPES = ['Beauty salon', 'Hair salon', 'Nail salon', 'Spa and wellness', 'Barbershop', 'Makeup studio', 'Skincare clinic', 'Other'];
export const LEGAL_TYPES = ['Sole establishment', 'Partnership', 'Limited liability company'];
export const MAX_DOC_BYTES = 10 * 1024 * 1024;
/** `scope` is who the document belongs to: the whole business, or one branch. `legal` limits it to one structure. */
export const DOC_TYPES = [
  { id: 'national_id', label: "Owner's National ID or Iqama", hint: 'Both sides, in one PDF or a clear photo.', scope: 'business', required: true },
  { id: 'commercial_registration', label: 'Commercial Registration (CR)', hint: 'From the Ministry of Commerce. One registration covers all your branches.', scope: 'business', required: true },
  { id: 'municipal_licence', label: 'Municipal licence (Balady)', hint: 'The current activity licence for this branch.', scope: 'branch', required: true },
  { id: 'national_address', label: 'National Address certificate', hint: 'The Saudi Post (SPL) certificate for this branch.', scope: 'branch', required: false },
  { id: 'vat', label: 'VAT registration certificate', hint: 'If the business is registered for VAT with ZATCA.', scope: 'business', required: false },
  { id: 'articles', label: 'Articles of association', hint: 'The current version for your company.', scope: 'business', required: true, legal: 'Limited liability company' },
  { id: 'partnership', label: 'Partnership agreement', hint: 'Signed by the partners.', scope: 'business', required: true, legal: 'Partnership' },
  { id: 'authorisation', label: 'Authorisation letter', hint: 'Only if you are not the owner.', scope: 'business', required: false },
];
export const docTypesFor = (legal) => DOC_TYPES.filter((t) => !t.legal || t.legal === legal);

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const cleanPhone = (p) => String(p ?? '').replace(/[\s()-]/g, '');
export const validPhone = (p) => /^\+?\d{9,15}$/.test(cleanPhone(p));

/** One branch as entered on the form. Returns the cleaned record, or throws with what to fix. */
export function cleanBranch(b = {}) {
  const text = (v, max) => String(v ?? '').trim().slice(0, max);
  const area = text(b.area, 60), address = text(b.address, 200), phone = text(b.phone, 30), email = text(b.email, 120);
  if (!area) throw new Error('Enter the location name, such as Al Olaya.');
  if (!address) throw new Error('Enter the full address.');
  if (!validPhone(phone)) throw new Error('Enter a valid branch phone number.');
  if (email && !EMAIL.test(email)) throw new Error('Enter a valid branch email, or leave it empty.');
  const out = { area, address, phone, email };
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!(Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng))) throw new Error('Set the map location for this branch.');
  Object.assign(out, { lat, lng });
  const time = (v) => Number.isInteger(v) && v >= 0 && v <= 1440;
  if (!(time(b.openTime) && time(b.closeTime) && b.openTime < b.closeTime)) throw new Error('Set opening and closing times.');
  Object.assign(out, { openTime: b.openTime, closeTime: b.closeTime });
  out.closedDays = [...new Set((Array.isArray(b.closedDays) ? b.closedDays : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].slice(0, 6);
  return out;
}

export function cleanBusiness(b = {}) {
  const name = String(b.name ?? '').trim().slice(0, 80), description = String(b.description ?? '').trim().slice(0, 500);
  if (!name) throw new Error('Enter the business name.');
  if (!BUSINESS_TYPES.includes(b.category)) throw new Error('Choose a business type.');
  if (description.length < 10) throw new Error('Describe the business in a sentence or two.');
  if (!LEGAL_TYPES.includes(b.legal)) throw new Error('Choose how the business is registered.');
  return { name, description, category: b.category, legal: b.legal };
}

/** Accepts a PDF, JPG or PNG up to 10 MB, judged by its first bytes and not by its name. */
export function checkDocument(bytes) {
  if (!bytes?.length) throw new Error('That file is empty. Choose another one.');
  if (bytes.length > MAX_DOC_BYTES) throw new Error('That file is over 10 MB. Compress it or take a smaller photo.');
  const starts = (...sig) => sig.every((v, i) => bytes[i] === v);
  const broken = 'That file looks damaged or incomplete. Export or photograph it again.';
  const tail = (n) => Array.from(bytes.slice(-n), (c) => String.fromCharCode(c)).join('');
  if (starts(0x25, 0x50, 0x44, 0x46)) {
    if (!tail(1024).includes('%%EOF')) throw new Error(broken);
    for (let i = 0; i < bytes.length - 8; i++) {
      // "/Encrypt" in the file means it opens only with a password.
      if (bytes[i] === 47 && String.fromCharCode(...bytes.slice(i, i + 8)) === '/Encrypt') throw new Error('That PDF is password protected. Remove the password and upload it again.');
    }
    return 'application/pdf';
  }
  if (starts(0x89, 0x50, 0x4e, 0x47)) { if (!tail(12).includes('IEND')) throw new Error(broken); return 'image/png'; }
  if (starts(0xff, 0xd8, 0xff)) { if (!tail(64).includes('\xff\xd9')) throw new Error(broken); return 'image/jpeg'; }
  throw new Error('Use a PDF, JPG or PNG file.');
}
