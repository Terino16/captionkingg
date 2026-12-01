export function putWithProgress(input: {
  url: string;
  body: Blob;
  contentType: string;
  onProgress?: (percent: number) => void;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", input.url);
    xhr.setRequestHeader("Content-Type", input.contentType);
    xhr.upload.onprogress = (event) => {
      if (!input.onProgress || !event.lengthComputable || event.total <= 0) {
        return;
      }
      input.onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      reject(new Error(`Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => {
      reject(
        new Error(
          "The upload was blocked before it reached storage. Check that the bucket allows PUT from this site.",
        ),
      );
    };
    xhr.send(input.body);
  });
}
