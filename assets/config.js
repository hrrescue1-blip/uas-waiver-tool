window.UWT_CONFIG = {
  live: true,                        // true = entry screen + usage logging are ON on the public host (owner said go live 2026-12-09); false = OFF there
  publicHost: 'hrrescue1-blip.github.io',
  logUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSfsAi2vu8q-Pa16CNinz8EpLovVS8BnVYACSd7TnvA8z5x43Q/formResponse',                        // Google Form formResponse URL ('' = do not send)
  logFields: { kind:'entry.171361722', session:'entry.396049767', host:'entry.1868365568', group:'entry.1781542840', detail:'entry.1748188074', purpose:'entry.850545536', code:'entry.379673266', events:'entry.2050199436' }, // 'entry.NNN' names
  codeRequestUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSfXju-zKGyXfPIVa6JZAFFn3SDFUhvI3ghzNvWheRqnkafxDg/viewform',                // link to the "request an access code" form ('' = hide the link)
  codesUrl: './data/access_codes.json', // {"codes":[{"id":"C01","sha256":"<hex of the upper-cased code>"}]}
  countViews: true,                  // true = count views and show the public view count even while the entry screen is off
  countPath: '/uas-waiver-tool/',     // page whose count is shown next to the credit line ('TOTAL' = whole GoatCounter site)
  goatcounter: 'absafety'                    // GoatCounter site code ('' = no view counting, hide the public counter)
};
