# 🚀 SvasthaOps – End-to-End MLOps Platform

<p align="center">
  <strong>Build. Train. Deploy. Monitor. Automate.</strong>
</p>

<p align="center">
  An end-to-end Machine Learning Operations platform designed to simplify and automate the complete machine learning lifecycle.
</p>

---

## 📌 Overview

**SvasthaOps** is a web-based MLOps platform built to streamline the machine learning lifecycle, from experiment tracking and model training to deployment, monitoring, and automated retraining.

It addresses the common challenges faced by developers and ML engineers, including environment inconsistencies, experiment management, model versioning, deployment complexity, and model performance monitoring.

The platform brings essential MLOps capabilities together in one centralized workspace, helping developers manage machine learning workflows more efficiently and reproducibly.

## 🎯 Project Objectives

- Simplify end-to-end machine learning workflows.
- Automate model training and deployment processes.
- Maintain experiment history and model versions.
- Provide centralized model management.
- Monitor model performance and detect data drift.
- Improve reproducibility through structured ML workflows.
- Provide a scalable foundation for production-oriented ML operations.

---

## ✨ Key Features

### 1. Authentication & Workspace Management
- JWT-based authentication.
- Role-based access management.
- User registration and login.
- Dedicated ML project workspaces.

### 2. Experiment Tracking
- Track machine learning experiments.
- Record hyperparameters and evaluation metrics.
- Maintain experiment history.
- Compare experiment results.

### 3. Model Registry & Versioning
- Centralized model registry.
- Model version management.
- Model lifecycle and promotion workflow.
- Model metadata and artifact management.

### 4. ML Training Engine
- Support for multiple machine learning frameworks.
- Scikit-learn training workflows.
- PyTorch training integration.
- TensorFlow training integration.
- Clustering and supervised learning workflows.

### 5. Model Deployment
- Model deployment management.
- Model artifact upload.
- REST API-based backend architecture.
- Deployment lifecycle management.

### 6. Monitoring & Drift Detection
- Model performance monitoring.
- Data drift detection.
- Health monitoring.
- Monitoring dashboards and analytics.

### 7. Automation & CI/CD Foundation
- Background task processing.
- Training and deployment task management.
- Retraining workflow foundation.
- Extensible pipeline orchestration.

### 8. Developer SDK
- Python SDK for interacting with SvasthaOps.
- Experiment and model workflow utilities.
- CLI support.
- Integration with ML development workflows.

---

## 🏗️ System Architecture

SvasthaOps follows a modular architecture consisting of a frontend application, backend API, machine learning services, and supporting infrastructure.

```text
                 ┌──────────────────────┐
                 │      USER            │
                 └──────────┬───────────┘
                            │
                 ┌──────────▼───────────┐
                 │   React Frontend     │
                 │   TypeScript + Vite  │
                 └──────────┬───────────┘
                            │ REST API
                 ┌──────────▼───────────┐
                 │     FastAPI          │
                 │   Backend Services   │
                 └──────────┬───────────┘
                            │
          ┌─────────────────┼─────────────────┐
          │                 │                 │
  ┌───────▼──────┐  ┌───────▼──────┐  ┌───────▼──────┐
  │ Experiment  