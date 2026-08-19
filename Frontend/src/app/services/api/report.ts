import { getSubProjectId } from "@/app/utils/localStorage";
import apiClient from "../schema";


export async function getreportgeneration(): Promise<any> {
    const jobid=localStorage.getItem("jobId");
  return apiClient<any>(
    `data/${getSubProjectId()}/${jobid}`);
}