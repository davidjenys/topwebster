// Probudí free Render API hned při načtení stránky, aby chat odpovídal bez čekání (ADR 0002).
try { fetch('https://api.bestweby.cz/health', { mode: 'cors', keepalive: true }).catch(function () {}); } catch (e) {}
