pipeline {
    agent any

    parameters {
        choice(
            name: 'DEPLOY_TARGET',
            choices: ['docker-compose', 'kubernetes', 'helm'],
            description: 'Target platform for automated FreshMart deployment'
        )
    }

    environment {
        DOCKER_COMPOSE = 'C:\\Users\\imani\\.docker\\cli-plugins\\docker-compose.exe'
        SONAR_SCANNER  = 'C:\\sonar-scanner\\sonar-scanner-8.5.0.16571-windows-x64\\bin\\sonar-scanner.bat'
    }

    stages {
        stage('Checkout') {
            steps {
                echo "Preparing FreshMart source code in ${env.WORKSPACE}"
            }
        }

        stage('Backend Build') {
            steps {
                dir('backend') {
                    bat 'npm ci'
                }
            }
        }

        stage('Backend Automated Tests') {
            steps {
                bat "\"%DOCKER_COMPOSE%\" up -d database"
                dir('backend') {
                    bat 'npm test -- --coverage'
                    bat 'npm run test:integration'
                }
            }
        }

        stage('Frontend Build & Lint') {
            steps {
                dir('frontend') {
                    bat 'npm ci'
                    bat 'npm run lint'
                    bat 'npm run build'
                }
            }
        }

        stage('Docker Compose Validation') {
            steps {
                bat "\"%DOCKER_COMPOSE%\" config --quiet"
            }
        }

        stage('SonarQube Analysis') {
            steps {
                withSonarQubeEnv('SonarQube') {
                    bat "\"%SONAR_SCANNER%\""
                }
            }
        }

        stage('Deploy') {
            steps {
                script {
                    if (params.DEPLOY_TARGET == 'docker-compose') {
                        bat "\"%DOCKER_COMPOSE%\" up -d --build"
                        powershell '''
                            $ErrorActionPreference = "Stop"
                            $retries = 10
                            for ($i = 1; $i -le $retries; $i++) {
                                try {
                                    $health = Invoke-RestMethod -Uri "http://localhost:5000/api/health" -TimeoutSec 5
                                    $front = (Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:5173" -TimeoutSec 5).StatusCode
                                    if ($health.status -eq "OK" -and $front -eq 200) {
                                        Write-Host "Deployment healthy: API=$($health.status), DB=$($health.database), Frontend=HTTP $front"
                                        exit 0
                                    }
                                } catch {
                                    Start-Sleep -Seconds 3
                                }
                            }
                            throw "FreshMart deployment health check failed after $retries attempts."
                        '''
                    } else if (params.DEPLOY_TARGET == 'kubernetes') {
                        bat 'kubectl apply -f k8s/namespace.yaml'
                        bat 'kubectl apply -f k8s/'
                        bat 'kubectl rollout status deployment/freshmart-backend -n freshmart --timeout=120s'
                        bat 'kubectl rollout status deployment/freshmart-frontend -n freshmart --timeout=120s'
                    } else if (params.DEPLOY_TARGET == 'helm') {
                        bat 'helm upgrade --install freshmart helm/freshmart --namespace freshmart --create-namespace --wait'
                    }
                }
            }
        }
    }

    post {
        success {
            echo "FreshMart CI/CD pipeline completed and deployed to ${params.DEPLOY_TARGET}!"
        }

        failure {
            echo 'FreshMart pipeline failed. Check Console Output.'
        }

        always {
            echo 'FreshMart pipeline execution finished.'
        }
    }
}
