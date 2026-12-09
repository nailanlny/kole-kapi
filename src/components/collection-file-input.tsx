'use client';

const MAX = 2 * 1024 * 1024;

export function CollectionFileInput() {
  return <label>Postman collection file
    <input type="file" name="file" accept=".json,application/json" required aria-describedby="collection-file-help"
      onChange={event => {
        const input = event.currentTarget;
        input.setCustomValidity((input.files?.[0]?.size ?? 0) > MAX ? 'A collection can be at most 2 MB.' : '');
        input.reportValidity();
      }} />
    <small id="collection-file-help">Export as Collection v2.1 from Postman. Up to 2 MB.</small>
  </label>;
}
