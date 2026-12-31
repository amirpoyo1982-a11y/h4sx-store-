(function (root) {
  const enabledValues = new Set(['1', 'true', 'on', 'yes']);

  root.H4SXPreviewBypass = {
    isEnabled(search = root.location.search) {
      const params = new URLSearchParams(search);
      return enabledValues.has(String(params.get('preview') || '').trim().toLowerCase());
    }
  };
})(window);
