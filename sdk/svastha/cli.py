"""
SvasthaOps CLI — Command Line Runner and Utilities
"""
import sys
import argparse
import subprocess
from typing import List, Optional


def run_command(args: argparse.Namespace, extra_cmd: List[str]):
    """Execute a training command wrapped in an automated Svastha experiment run."""
    import svastha

    if not extra_cmd:
        print("Error: No execution command specified. Example: svastha run --project my_proj python train.py")
        sys.exit(1)

    project_id = args.project or "default_project"
    run_name = args.name or f"CLI-Run: {' '.join(extra_cmd)}"
    tags = args.tags.split(",") if args.tags else ["cli_runner"]

    print(f"🚀 [SvasthaOps] Initializing CLI Run for project '{project_id}'...")
    with svastha.init(project_id=project_id, run_name=run_name, tags=tags, entry_point=extra_cmd[0]) as run:
        print(f"📡 [SvasthaOps] Run registered with ID: {run.run_id}")
        print(f"⚡ [SvasthaOps] Executing: {' '.join(extra_cmd)}\n" + "=" * 60)

        # Run process and stream stdout/stderr
        proc = subprocess.Popen(
            extra_cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
            universal_newlines=True,
        )

        logs = []
        if proc.stdout:
            for line in iter(proc.stdout.readline, ""):
                sys.stdout.write(line)
                sys.stdout.flush()
                logs.append(line)

        proc.wait()
        exit_code = proc.returncode

        print("=" * 60)
        if exit_code == 0:
            print(f"✅ [SvasthaOps] Command finished successfully (exit code 0). Run finalized.")
            run.finish(status="completed", exit_code=0, output_log="".join(logs[-100:]))
        else:
            print(f"❌ [SvasthaOps] Command failed with exit code {exit_code}.")
            run.finish(
                status="failed",
                exit_code=exit_code,
                error=f"Process exited with non-zero code {exit_code}",
                output_log="".join(logs[-100:]),
            )
            sys.exit(exit_code)


def main():
    """Main CLI entrypoint for `svastha`."""
    parser = argparse.ArgumentParser(
        prog="svastha",
        description="SvasthaOps MLOps CLI Client"
    )
    subparsers = parser.add_subparsers(dest="subcommand", help="Subcommand to execute")

    # `svastha run`
    run_parser = subparsers.add_parser("run", help="Wrap and run an external script with automated tracking")
    run_parser.add_argument("--project", "-p", required=False, help="Project ID")
    run_parser.add_argument("--name", "-n", required=False, help="Experiment Run Name")
    run_parser.add_argument("--tags", "-t", required=False, help="Comma-separated tags")

    args, extra_cmd = parser.parse_known_args()

    if args.subcommand == "run":
        run_command(args, extra_cmd)
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
