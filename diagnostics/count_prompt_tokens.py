#!/usr/bin/env python3
"""Count tokens in prompt text using a model's tiktoken encoding."""

import argparse
from pathlib import Path

try:
    import tiktoken
except ImportError as exc:
    raise SystemExit(
        "Missing dependency. Install it with: python3 -m pip install tiktoken"
    ) from exc

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PROMPT_DIR = ROOT / "data" / "label" / "promt"
DEFAULT_BATCH_DIR = ROOT / "data" / "label" / "batches"


def count_tokens(text: str, model: str = "gpt-4o") -> int:
    """Return the tokenizer count for text using the named model's encoding."""
    encoding = tiktoken.encoding_for_model(model)
    return len(encoding.encode(text))


def count_prompt_directory(
    prompt_dir: Path,
    model: str = "gpt-4o",
    batch_dir: Path = DEFAULT_BATCH_DIR,
) -> tuple[list[tuple[str, int, int, int]], int]:
    """Count prompt instructions, attached CSV data, and their total tokens."""
    files = sorted(prompt_dir.glob("batch_*_prompt.txt"))
    if not files:
        raise FileNotFoundError(f"No batch prompt files found in {prompt_dir}")
    counts = []
    for path in files:
        batch_name = path.name.replace("_prompt.txt", ".csv")
        batch_path = batch_dir / batch_name
        if not batch_path.exists():
            raise FileNotFoundError(f"Matching input CSV not found: {batch_path}")
        prompt_tokens = count_tokens(path.read_text(encoding="utf-8"), model)
        csv_tokens = count_tokens(batch_path.read_text(encoding="utf-8-sig"), model)
        counts.append((path.name, prompt_tokens, csv_tokens, prompt_tokens + csv_tokens))
    return counts, sum(total for _, _, _, total in counts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default="gpt-4o", help="Model name supported by tiktoken (default: gpt-4o)")
    parser.add_argument("--prompt-dir", type=Path, default=DEFAULT_PROMPT_DIR)
    parser.add_argument("--batch-dir", type=Path, default=DEFAULT_BATCH_DIR)
    args = parser.parse_args()

    try:
        encoding_name = tiktoken.encoding_for_model(args.model).name
    except KeyError as exc:
        raise SystemExit(
            f"Unknown model {args.model!r} to tiktoken. Choose a supported model, "
            "or use --model gpt-4o for the o200k_base encoding."
        ) from exc

    counts, total = count_prompt_directory(args.prompt_dir, args.model, args.batch_dir)
    print(f"Model tokenizer: {args.model} ({encoding_name})")
    for filename, prompt_tokens, csv_tokens, combined in counts:
        print(
            f"{filename}: instructions {prompt_tokens:,} + attached CSV "
            f"{csv_tokens:,} = {combined:,} input tokens"
        )
    print(f"TOTAL INPUT TEXT: {total:,} tokens across {len(counts)} prompt/CSV pairs")


if __name__ == "__main__":
    main()
