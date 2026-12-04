from setuptools import setup, find_packages

setup(
    name="svasthaops",
    version="0.1.0",
    description="Official Python SDK & Client for SvasthaOps MLOps Platform",
    author="SvasthaOps Team",
    packages=find_packages(),
    python_requires=">=3.8",
    install_requires=[
        "urllib3>=1.26.0",
    ],
    extras_require={
        "sklearn": ["scikit-learn>=1.0.0", "joblib>=1.0.0"],
        "torch": ["torch>=1.10.0"],
        "all": ["scikit-learn>=1.0.0", "joblib>=1.0.0", "torch>=1.10.0"],
    },
    entry_points={
        "console_scripts": [
            "svastha=svastha.cli:main",
        ],
    },
    classifiers=[
        "Programming Language :: Python :: 3",
        "License :: OSI Approved :: MIT License",
        "Operating System :: OS Independent",
        "Topic :: Scientific/Engineering :: Artificial Intelligence",
    ],
)
