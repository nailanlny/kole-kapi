'use client';

const MAX = 512 * 1024;

export function EnvironmentFileInput() {
  return <label>Postman environment file
    <input type="file" name="file" accept=".json,application/json" required aria-describedby="environment-file-help"
      onChange={event => {
        const input = event.currentTarget;
        input.setCustomValidity((input.files?.[0]?.size ?? 0) > MAX ? 'An environment can be at most 512 KB.' : '');
        input.reportValidity();
      }} />
    <small id="environment-file-help">Export the environment from Postman. Up to 512 KB. Secret values are removed before saving.</small>
  </label>;
}
