#!/usr/bin/env python
"""
SmartScale Workstation Pre-flight Health & Environment Diagnostic
================================================================
Runs a complete hardware, runtime, database, and serial interface validation
to verify readiness for production deployment on Windows 10/11.

Usage:
    python scripts/preflight_check.py
"""
import sys
import os
import shutil
import subprocess

# Add project root to sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))


def check_python_environment():
    print("[1/5] Checking Python Runtime & Packages...")
    py_ver = f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"
    status = "OK" if sys.version_info >= (3, 11) else "WARNING (< 3.11)"
    print(f"      * Python Version: {py_ver} [{status}]")

    required_pkgs = [
        "fastapi",
        "uvicorn",
        "pydantic",
        "sqlalchemy",
        "alembic",
        "serial",
        "bcrypt",
        "pytest",
    ]
    missing = []
    for pkg in required_pkgs:
        try:
            __import__(pkg)
        except ImportError:
            missing.append(pkg)

    if missing:
        print(f"      [!] Missing Python packages: {', '.join(missing)}")
        return False
    print(f"      * Core Packages: 8/8 verified ({', '.join(required_pkgs)})")
    return True


def check_node_environment():
    print("\n[2/5] Checking Node.js & Package Managers...")
    node_path = shutil.which("node")
    if not node_path:
        print("      [!] Node.js not detected on PATH.")
        return False

    try:
        node_out = subprocess.check_output(["node", "-v"], text=True).strip()
        print(f"      * Node.js Version: {node_out}")
    except Exception as e:
        print(f"      [!] Node check failed: {e}")
        return False

    pnpm_path = shutil.which("pnpm")
    npm_path = shutil.which("npm")
    print(f"      * Package Manager: {'pnpm (' + pnpm_path + ')' if pnpm_path else 'npm (' + str(npm_path) + ')'}")
    return True


def check_database():
    print("\n[3/5] Checking Database Connectivity & Schema...")
    from backend.app.core.config import settings
    from backend.app.db.session import engine
    from backend.app.models.product import Product
    from backend.app.models.scale_device import ScaleDevice
    from backend.app.models.user import User
    from sqlalchemy.orm import sessionmaker

    print(f"      * Configured Database URL: {settings.DATABASE_URL.split('@')[-1] if '@' in settings.DATABASE_URL else settings.DATABASE_URL}")

    try:
        SessionLocal = sessionmaker(bind=engine)
        db = SessionLocal()
        admin_count = db.query(User).count()
        prod_count = db.query(Product).count()
        scale_count = db.query(ScaleDevice).count()
        db.close()
        print(f"      * DB Operational: {admin_count} users, {prod_count} products, {scale_count} scale devices registered.")
        return True
    except Exception as e:
        print(f"      [!] Database connection failed: {e}")
        return False


def check_serial_ports():
    print("\n[4/5] Checking Serial Hardware Interfaces (COM Ports)...")
    try:
        import serial.tools.list_ports
        ports = list(serial.tools.list_ports.comports())
        if not ports:
            print("      [!] No serial COM ports detected on workstation.")
            return True

        physical = []
        virtual = []
        for p in ports:
            desc = p.description or ""
            if "bluetooth" in desc.lower() or "bthenum" in (p.hwid or "").lower():
                virtual.append(p.device)
            else:
                physical.append(f"{p.device} ({desc})")

        if physical:
            print(f"      * Physical USB/Serial Adapters: {', '.join(physical)}")
        else:
            print("      * Physical USB/Serial Adapters: None (Plug in scale USB/RS232 adapter).")

        print(f"      * Total Detected COM Ports: {len(ports)} ({len(physical)} physical, {len(virtual)} Bluetooth)")
        return True
    except Exception as e:
        print(f"      [!] COM port inspection failed: {e}")
        return False


def check_frontend_bundle():
    print("\n[5/5] Checking Frontend Production Build...")
    dist_index = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist", "index.html")
    if os.path.exists(dist_index):
        size_kb = os.path.getsize(dist_index) / 1024
        print(f"      * Production Assets: Present (dist/index.html - {size_kb:.1f} KB)")
        return True
    else:
        print("      [!] Production bundle not yet built. Run: cd frontend; pnpm build")
        return False


def main():
    print("=" * 65)
    print("  SmartScale Inventory OS - Workstation Pre-flight Health Check")
    print("=" * 65)

    results = [
        check_python_environment(),
        check_node_environment(),
        check_database(),
        check_serial_ports(),
        check_frontend_bundle(),
    ]

    print("\n" + "=" * 65)
    if all(results):
        print("  [SUCCESS] All workstation systems operational and ready for use!")
        print("  Launch SmartScale with: scripts\\start_all.bat")
    else:
        print("  [WARNING] Some pre-flight checks flagged items. Review above output.")
    print("=" * 65 + "\n")


if __name__ == "__main__":
    main()
