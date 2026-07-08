// Resilient DNS for the whole process. Import this FIRST in any entry script.
//
// This laptop's OS resolver INTERMITTENTLY fails to resolve Google domains
// (getaddrinfo ENOENT for youtube.googleapis.com / fonts.gstatic.com /
// www.googleapis.com), which silently breaks YouTube uploads and any other
// Google API call — the short renders but never publishes.
//
// `dns.setServers([...])` does NOT help here: it only affects dns.resolve*,
// while fetch / googleapis / node http resolve names via dns.lookup ->
// getaddrinfo -> the (flaky) OS resolver. So we patch dns.lookup: try the OS
// resolver first, and on failure fall back to resolve4/resolve6 against public
// DNS (8.8.8.8 / 1.1.1.1), which queries the server directly and bypasses the
// broken OS resolver/cache. Normal resolution is untouched; the fallback only
// kicks in when the OS lookup actually errors.
import dns from "node:dns";

const PUBLIC = ["8.8.8.8", "8.8.4.4", "1.1.1.1"];
try {
  dns.setServers(PUBLIC);
} catch {}
if (dns.setDefaultResultOrder) {
  try {
    dns.setDefaultResultOrder("ipv4first");
  } catch {}
}

const resolver = new dns.promises.Resolver();
resolver.setServers(PUBLIC);

const origLookup = dns.lookup.bind(dns);

if (!dns.lookup.__patchedForFlakyResolver) {
  const patched = function patchedLookup(hostname, options, callback) {
    if (typeof options === "function") {
      callback = options;
      options = {};
    }
    options = options || {};
    origLookup(hostname, options, (err, address, family) => {
      if (!err) return callback(null, address, family);
      // OS resolver failed — fall back to public DNS directly.
      const wantAll = options.all === true;
      resolver
        .resolve4(hostname)
        .then((addrs) => {
          if (!addrs || !addrs.length) throw new Error("no A records");
          if (wantAll) return callback(null, addrs.map((a) => ({ address: a, family: 4 })));
          callback(null, addrs[0], 4);
        })
        .catch(() =>
          resolver
            .resolve6(hostname)
            .then((addrs) => {
              if (!addrs || !addrs.length) throw new Error("no AAAA records");
              if (wantAll) return callback(null, addrs.map((a) => ({ address: a, family: 6 })));
              callback(null, addrs[0], 6);
            })
            .catch(() => callback(err)), // give back the ORIGINAL error if both fail
        );
    });
  };
  patched.__patchedForFlakyResolver = true;
  dns.lookup = patched;
}
