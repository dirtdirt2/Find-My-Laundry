
export async function sendVerificationEmail(email, code) {
  const relayUrl = process.env.EMAIL_RELAY_URL;
  const relaySecret = process.env.EMAIL_RELAY_SECRET;

  if (!relayUrl || !relaySecret) {
    throw new Error('Email relay is not configured.');
  }

  const text = `Your Find My Laundry verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`;

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto;">
      <h2>Find My Laundry</h2>
      <p>Use this verification code to verify your email address:</p>
      <h1 style="letter-spacing: 8px;">${code}</h1>
      <p>This code expires in <strong>10 minutes</strong>.</p>
      <p>If you did not request this, you can ignore this email.</p>
    </div>
  `;

  const response = await fetch(relayUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      secret: relaySecret,
      to: email,
      subject: 'Verify your Find My Laundry account',
      text,
      html,
    }),
  });

  if (!response.ok) {
    throw new Error(`Email relay request failed: ${response.status}`);
  }

  const result = await response.json();

  if (!result.success) {
    throw new Error(result.error || 'Email relay could not send the message.');
  }
}
