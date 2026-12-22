// OFX statements: they are read by the API; the screen only needs to recognise the file.

/** Whether the bytes look like an OFX file (any version). */
export const isOfx = (bytes: Uint8Array) => /OFXHEADER|<OFX>/i.test(new TextDecoder("latin1").decode(bytes.subarray(0, 4096)));
