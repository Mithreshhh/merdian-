/**
 * Lead capture service.
 * In production, replace the console.log with a real API call.
 */

function getUTMParams() {
  const params = new URLSearchParams(window.location.search);
  return {
    utm_source: params.get('utm_source') || '',
    utm_medium: params.get('utm_medium') || '',
    utm_campaign: params.get('utm_campaign') || '',
    utm_content: params.get('utm_content') || '',
  };
}

export async function submitLead(payload) {
  const data = {
    ...payload,
    ...getUTMParams(),
    submitted_at: new Date().toISOString(),
    page: window.location.pathname,
  };

  // In production, replace this with a real endpoint:
  // const res = await fetch('/api/leads', {
  //   method: 'POST',
  //   headers: { 'Content-Type': 'application/json' },
  //   body: JSON.stringify(data),
  // });
  // if (!res.ok) throw new Error('Lead submission failed');
  // return res.json();

  console.log('[Meridian Lead]', data);
  return { ok: true };
}
