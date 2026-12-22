// CPF of the payer: Asaas requires it to charge. Checked here (client and server) and sent only to Asaas; the app keeps
// only the Asaas customer id, never the number.

export const cpfDigits = (value: string) => value.replace(/\D/g, "");

/** 12345678909 → 123.456.789-09 while typing. */
export function formatCpf(value: string): string {
  const d = cpfDigits(value).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

const checkDigit = (digits: number[], weightStart: number) => {
  const sum = digits.reduce((total, digit, i) => total + digit * (weightStart - i), 0);
  const rest = (sum * 10) % 11;
  return rest === 10 ? 0 : rest;
};

/** The two check digits match and the number is not one digit repeated (000.000.000-00 passes the math). */
export function isValidCpf(value: string): boolean {
  const d = cpfDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const nums = [...d].map(Number);
  return checkDigit(nums.slice(0, 9), 10) === nums[9] && checkDigit(nums.slice(0, 10), 11) === nums[10];
}
