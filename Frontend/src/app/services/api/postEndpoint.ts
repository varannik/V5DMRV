export interface EndPointType {
  apiKey: string;
  apiEndpoint: string;
}

export const postEndpoint = async (data: EndPointType): Promise<any> => {
  const res = await fetch("/api/PostData", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });

  if (!res.ok) {
    throw new Error(`Failed to post endpoint: ${res.status} ${res.statusText}`);
  }

  return res.json();
};

