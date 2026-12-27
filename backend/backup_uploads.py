"""Copy every uploaded file (portraits, maps, session images, music) from the production R2 bucket to this computer.

The database backup holds only the files' keys, not the files, and R2 keeps no history, so this is their only second copy.

    python backup_uploads.py            # reads ~/dnd-prod-r2.env, writes ~/dnd-backups/uploads/...

* It only READS the bucket: the token in the env file should be "Object Read only" for that one bucket.
* It adds and never deletes. A file that has left the bucket is kept here, because undoing a wrong delete is the point.
* Safe to re-run: files already here at the right size are skipped.
* It refuses a folder inside this repository (public) or OneDrive (synced).

The env file needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET. The steps and how often to run it:
docs/deployment.md › Backups. It deliberately doesn't import the app, whose settings point at the dev database.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
REQUIRED = ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET")


@dataclass
class Result:
    copied: int = 0
    skipped: int = 0
    total_bytes: int = 0
    only_here: int = 0
    failed: list = field(default_factory=list)


def check_destination(dest: Path) -> Path:
    dest = Path(dest).expanduser().resolve()
    if dest == REPO or REPO in dest.parents:
        raise ValueError(f"{dest} is inside the repository, which is public. Choose a folder outside it.")
    if any(part.lower().startswith("onedrive") for part in dest.parts):
        raise ValueError(f"{dest} is inside OneDrive, which would sync it. Choose a folder outside it.")
    return dest


def local_path(dest: Path, key: str) -> Path:
    path = (dest / key).resolve()
    if dest.resolve() not in path.parents:
        raise ValueError("the key points outside the backup folder")
    return path


def list_objects(client, bucket: str) -> list[dict]:
    objects, token = [], None
    while True:
        extra = {"ContinuationToken": token} if token else {}
        page = client.list_objects_v2(Bucket=bucket, Prefix="", **extra)
        objects += [o for o in page.get("Contents", []) if not o["Key"].endswith("/")]
        if not page.get("IsTruncated"):
            return objects
        token = page["NextContinuationToken"]


def _download(client, bucket: str, obj: dict, path: Path) -> None:
    body = client.get_object(Bucket=bucket, Key=obj["Key"])["Body"].read()
    if len(body) != obj["Size"]:
        raise ValueError(f"got {len(body)} bytes, expected {obj['Size']}")
    # For a file uploaded in one piece (all of ours) the ETag is its MD5.
    etag = obj.get("ETag", "").strip('"')
    if re.fullmatch(r"[0-9a-f]{32}", etag) and hashlib.md5(body).hexdigest() != etag:
        raise ValueError("the contents don't match the bucket's checksum")
    path.parent.mkdir(parents=True, exist_ok=True)
    # Written under another name first, so an interrupted run never leaves half a file that looks finished.
    part = path.with_name(path.name + ".part")
    part.write_bytes(body)
    os.replace(part, path)


def backup(client, bucket: str, dest: Path) -> Result:
    result, in_bucket = Result(), set()
    for obj in list_objects(client, bucket):
        try:
            path = local_path(dest, obj["Key"])
            in_bucket.add(path)
            result.total_bytes += obj["Size"]
            if path.is_file() and path.stat().st_size == obj["Size"]:
                result.skipped += 1
                continue
            _download(client, bucket, obj, path)
            result.copied += 1
        except Exception as exc:  # one bad file must not stop the rest; main() exits non-zero
            result.failed.append((obj["Key"], str(exc)))
    # Only uploads/ is compared: the database dumps sit beside it.
    here = {p.resolve() for p in (dest / "uploads").rglob("*") if p.is_file() and p.suffix != ".part"}
    result.only_here = len(here - in_bucket)
    return result


def make_client(env: dict):
    missing = [name for name in REQUIRED if not env.get(name)]
    if missing:
        raise ValueError("missing in the env file: " + ", ".join(missing))
    import boto3

    return boto3.client(
        "s3",
        endpoint_url=f"https://{env['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
        aws_access_key_id=env["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=env["R2_SECRET_ACCESS_KEY"],
        region_name="auto",
    )


def main(argv=None) -> int:
    from dotenv import dotenv_values

    parser = argparse.ArgumentParser(description="Copy the production uploads bucket to this computer.")
    # The keys start with "uploads/", so the files land in ~/dnd-backups/uploads/.
    parser.add_argument("--dest", type=Path, default=Path.home() / "dnd-backups")
    parser.add_argument("--env-file", type=Path, default=Path.home() / "dnd-prod-r2.env")
    args = parser.parse_args(argv)
    try:
        dest = check_destination(args.dest)
        if not args.env_file.is_file():
            raise ValueError(f"{args.env_file} does not exist (docs/deployment.md, Backups)")
        env = dotenv_values(args.env_file, encoding="utf-8-sig")  # Notepad may add a BOM
        client = make_client(env)
        result = backup(client, env["R2_BUCKET"], dest)
    except Exception as exc:
        print(f"Backup failed: {exc}", file=sys.stderr)
        return 1
    print(f"{result.copied} copied, {result.skipped} already here, {result.total_bytes / 1024 / 1024:.1f} MB in the bucket.")
    if result.only_here:
        print(f"{result.only_here} kept here that are no longer in the bucket.")
    for key, why in result.failed:
        print(f"FAILED {key}: {why}", file=sys.stderr)
    return 1 if result.failed else 0


if __name__ == "__main__":
    sys.exit(main())
