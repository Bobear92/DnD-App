"""backup_uploads.py — the laptop copy of the production R2 bucket (production-ready T9). Fake S3 client, no network."""
import hashlib
import io
from pathlib import Path

import pytest

import backup_uploads as bu


class FakeBucket:
    def __init__(self, objects):
        self.objects = dict(objects)
        self.downloads = []
        self.corrupt = {}

    def list_objects_v2(self, Bucket, Prefix, ContinuationToken=None):
        keys = sorted(self.objects)
        start = int(ContinuationToken or 0)
        more = start + 2 < len(keys)  # tiny pages so pagination is exercised
        contents = [{"Key": k, "Size": len(self.objects[k]),
                     "ETag": f'"{hashlib.md5(self.objects[k]).hexdigest()}"'} for k in keys[start:start + 2]]
        return {"Contents": contents, "IsTruncated": more,
                **({"NextContinuationToken": str(start + 2)} if more else {})}

    def get_object(self, Bucket, Key):
        self.downloads.append(Key)
        return {"Body": io.BytesIO(self.corrupt.get(Key, self.objects[Key]))}


FILES = {f"uploads/maps/1/{i}.png": f"image {i}".encode() for i in range(5)}


def test_copies_every_page_of_the_bucket(tmp_path):
    result = bu.backup(FakeBucket(FILES), "b", tmp_path)
    assert (result.copied, result.skipped, result.failed) == (5, 0, [])
    for key, data in FILES.items():
        assert (tmp_path / key).read_bytes() == data


def test_a_second_run_downloads_only_what_is_new(tmp_path):
    bucket = FakeBucket(FILES)
    bu.backup(bucket, "b", tmp_path)
    bucket.downloads.clear()
    bucket.objects["uploads/npcs/1/new.png"] = b"new"
    result = bu.backup(bucket, "b", tmp_path)
    assert bucket.downloads == ["uploads/npcs/1/new.png"]
    assert (result.copied, result.skipped) == (1, 5)


def test_a_file_deleted_from_the_bucket_is_kept_here(tmp_path):
    bucket = FakeBucket(FILES)
    bu.backup(bucket, "b", tmp_path)
    (tmp_path / "database.dump").write_bytes(b"x")  # not an upload, so not counted
    del bucket.objects["uploads/maps/1/0.png"]
    result = bu.backup(bucket, "b", tmp_path)
    assert (tmp_path / "uploads/maps/1/0.png").read_bytes() == b"image 0"
    assert result.only_here == 1


def test_a_half_written_file_is_fetched_again(tmp_path):
    half = tmp_path / "uploads/maps/1/0.png"
    half.parent.mkdir(parents=True)
    half.write_bytes(b"im")
    bu.backup(FakeBucket(FILES), "b", tmp_path)
    assert half.read_bytes() == b"image 0"


@pytest.mark.parametrize("bad", [b"imag", b"IMAGE 1"])  # wrong size, wrong contents
def test_a_bad_download_is_reported_not_saved_and_the_rest_continue(tmp_path, bad):
    bucket = FakeBucket(FILES)
    bucket.corrupt["uploads/maps/1/1.png"] = bad
    result = bu.backup(bucket, "b", tmp_path)
    assert [key for key, _ in result.failed] == ["uploads/maps/1/1.png"]
    assert not (tmp_path / "uploads/maps/1/1.png").exists()
    assert result.copied == 4


def test_a_key_cannot_write_outside_the_folder(tmp_path):
    dest = tmp_path / "backup"
    result = bu.backup(FakeBucket({"../escape.png": b"x"}), "b", dest)
    assert len(result.failed) == 1
    assert not (tmp_path / "escape.png").exists()


@pytest.mark.parametrize("dest", [bu.REPO, bu.REPO / "backend" / "x", Path.home() / "OneDrive" / "backups"])
def test_refuses_the_repository_and_onedrive(dest):
    with pytest.raises(ValueError):
        bu.check_destination(dest)


def test_missing_settings_are_named():
    with pytest.raises(ValueError, match="R2_SECRET_ACCESS_KEY, R2_BUCKET"):
        bu.make_client({"R2_ACCOUNT_ID": "a", "R2_ACCESS_KEY_ID": "b"})


def test_main_exits_non_zero_when_a_file_fails(tmp_path, monkeypatch):
    env = tmp_path / "r2.env"
    env.write_text("R2_ACCOUNT_ID=a\nR2_ACCESS_KEY_ID=b\nR2_SECRET_ACCESS_KEY=c\nR2_BUCKET=d\n", encoding="utf-8-sig")
    bucket = FakeBucket(FILES)
    monkeypatch.setattr(bu, "make_client", lambda _env: bucket)
    args = ["--dest", str(tmp_path / "out"), "--env-file", str(env)]
    assert bu.main(args) == 0
    bucket.objects["uploads/maps/1/9.png"] = b"nine"
    bucket.corrupt["uploads/maps/1/9.png"] = b"no"
    assert bu.main(args) == 1


def test_main_fails_without_the_env_file(tmp_path):
    assert bu.main(["--dest", str(tmp_path), "--env-file", str(tmp_path / "none.env")]) == 1
