export function validateSettings(body) {
  const limits = { accountTitle: 120, accountNumber: 50, bankName: 120, iban: 34, instructions: 2000 };
  for (const [key, max] of Object.entries(limits)) {
    if (typeof body[key] !== 'string' || body[key].length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(body[key])) return false;
  }
  if (typeof body.isEnabled !== 'boolean') return false;
  if (body.isEnabled && (!body.accountTitle.trim() || !body.accountNumber.trim())) return false;
  return !body.iban || /^[A-Za-z0-9 ]{15,34}$/.test(body.iban);
}

export function parseImage(input) {
  if (typeof input !== 'string' || input.length > 700000) return null;
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(input);
  if (!match) return null;
  const data = Buffer.from(match[2], 'base64');
  const png = data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const jpeg = data.length > 4 && data[0] === 0xff && data[1] === 0xd8 && data.at(-2) === 0xff && data.at(-1) === 0xd9;
  if (data.length > 500000 || !(match[1] === 'png' ? png : jpeg)) return null;
  return { data, mime: `image/${match[1]}` };
}
