import { createApiApp } from "../../server/_core/apiApp";

export const config = { api: { bodyParser: false, externalResolver: true } };

export default createApiApp();
