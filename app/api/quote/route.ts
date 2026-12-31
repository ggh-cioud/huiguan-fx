import { getPair, apiError } from "@/lib/fx-server";
import { requestRates } from "@/lib/worker-rates";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const data = await getPair(params.get("from") || "USD", params.get("to") || "CNY", requestRates());
    return Response.json(data, { headers: { "Cache-Control": "no-store", "X-Huiguan-Origin": "huiguan-worker-v1", "X-Data-Frequency": data.frequency } });
  } catch (error) { return apiError(error, "quote"); }
}
