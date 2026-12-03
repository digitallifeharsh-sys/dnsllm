import Setting from '../models/Setting.js';
const otpService = {
  async send(phone) {
    const apiKey = await Setting.get('twofactor_api_key');
    if (!apiKey) throw new Error('2Factor API key is not configured.');
    const response = await fetch(
      'https://2factor.in/API/V1/' + encodeURIComponent(apiKey) + '/SMS/' + encodeURIComponent('91' + phone) + '/AUTOGEN',
      { method: 'POST', signal: AbortSignal.timeout(20000) }
    );
    const data = await response.json();
    if (!response.ok || data.Status !== 'Success' || !data.Details) throw new Error('Could not send OTP. Check 2Factor configuration and mobile number.');
    return String(data.Details);
  },
  async verify(sessionId, otp) {
    const apiKey = await Setting.get('twofactor_api_key');
    if (!apiKey) throw new Error('2Factor API key is not configured.');
    const response = await fetch(
      'https://2factor.in/API/V1/' + encodeURIComponent(apiKey) + '/SMS/VERIFY/' + encodeURIComponent(sessionId) + '/' + encodeURIComponent(otp),
      { method: 'POST', signal: AbortSignal.timeout(20000) }
    );
    const data = await response.json();
    return response.ok && data.Status === 'Success' && data.Details === 'OTP Matched';
  }
};
export default otpService;
