const EMAIL_PATTERN =
  /^[A-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?\.)+[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i;

export const isValidEmail = (email) => EMAIL_PATTERN.test(email.trim());

export const getPasswordRequirements = (password) => [
  { label: "At least 8 characters", met: password.length >= 8 },
  { label: "An uppercase letter", met: /[A-Z]/.test(password) },
  { label: "A lowercase letter", met: /[a-z]/.test(password) },
  { label: "A number", met: /\d/.test(password) },
  { label: "A special character", met: /[^A-Za-z0-9]/.test(password) },
];

export const isStrongPassword = (password) =>
  getPasswordRequirements(password).every(({ met }) => met);
