import type { NextApiRequest, NextApiResponse } from "next";
// The group broadcast workflow is retired. All new requests use the authenticated
// shared API, including when a stale desktop tab attempts an old operation.
export default function handler(req: NextApiRequest,res: NextApiResponse) {
 res.setHeader("Cache-Control","no-store");
 return res.status(410).json({error:"Cambio turno per gruppo disattivato. Aggiorna la pagina e seleziona il collega dello stesso settore."});
}
