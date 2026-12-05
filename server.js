const https = require('https');
const http = require('http');
const fs = require('fs');

const PORT_HTTPS = 443;  // Puerto seguro estándar HTTPS (no necesitas escribirlo en el móvil)
const PORT_HTTP = 80;    // Tu servidor web actual en el puerto 80

const options = {
    key: fs.readFileSync('server.key'),
    cert: fs.readFileSync('server.crt')
};

// Headers de seguridad añadidos a TODAS las respuestas HTTPS
const SECURITY_HEADERS = {
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin'
};

https.createServer(options, (req, res) => {
    const proxyReq = http.request({
        hostname: 'localhost',
        port: PORT_HTTP,
        path: req.url,
        method: req.method,
        headers: req.headers
    }, (proxyRes) => {
        res.writeHead(proxyRes.statusCode, Object.assign({}, proxyRes.headers, SECURITY_HEADERS));
        proxyRes.pipe(res, { end: true });
    });

    req.pipe(proxyReq, { end: true });

    proxyReq.on('error', (err) => {
        res.writeHead(502, SECURITY_HEADERS);
        res.end('Error: Tu servidor local en el puerto 80 no esta encendido.');
    });
}).listen(PORT_HTTPS, () => {
    console.log('----------------------------------------------------');
    console.log(`¡HTTPS ACTIVO EN PUERTO 443 -> 80 (SIN INTERNET)!`);
    console.log(`Entra desde tu telefono simplemente poniendo: https://192.168.1.221`);
    console.log(`Conexión cifrada TLS + headers de seguridad activados.`);
    console.log('----------------------------------------------------');
});
