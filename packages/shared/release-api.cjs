function releaseApiUrl(value) {
  const api = URL.parse(value?.trim() || '');
  const host = api?.hostname.replace(/\.$/, '');
  if (api?.protocol !== 'https:' || !/^\/v1\/?$/.test(api.pathname) ||
      api.username || api.password || api.search || api.hash ||
      !host.includes('.') || host.endsWith('.localhost') || host.endsWith('.example') ||
      host === '127.0.0.1' || /(^|\.)esportedepatos\.com\.br$|^(api-)?esporte\.testes-techcode\.shop$/.test(host)) {
    throw new Error('Configure EXPO_PUBLIC_API_URL com o endereço HTTPS da API do Nacional, terminando em /v1.');
  }
  return api.origin + '/v1';
}

module.exports = { releaseApiUrl };
