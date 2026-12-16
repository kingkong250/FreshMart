
pipeline {
    agent any

    stages {

        stage('Checkout') {
            steps {
                echo 'Preparing FreshMart source code'
            }
        }

        stage('Backend Build') {
            steps {
                dir('C:\\Users\\imani\\FreshMart\\backend') {
                    bat 'npm ci'
                }
            }
        }

        stage('Backend Automated Tests') {
            steps {
                dir('C:\\Users\\imani\\FreshMart\\backend') {
                    bat 'npm test -- --coverage'
                }
            }
        }

        stage('Frontend Build') {
            steps {
                dir('C:\\Users\\imani\\FreshMart\\frontend') {
                    bat 'npm ci'
                    bat 'npm run build'
                }
            }
        }

        stage('Docker Compose Validation') {
            steps {
                dir('C:\\Users\\imani\\FreshMart') {
                    bat '"C:\\Users\\imani\\.docker\\cli-plugins\\docker-compose.exe" config'
                }
            }
        }

        stage('SonarQube Analysis') {
            steps {
                dir('C:\\Users\\imani\\FreshMart') {
                    withSonarQubeEnv('SonarQube') {
                        bat '''
                            "C:\\sonar-scanner\\sonar-scanner-8.5.0.16571-windows-x64\\bin\\sonar-scanner.bat"
                        '''
                    }
                }
            }
        }
    }

    post {
        success {
            echo 'FreshMart CI/CD pipeline completed successfully!'
            echo 'Backend tests, frontend build, Docker validation and SonarQube analysis passed.'
        }

        failure {
            echo 'FreshMart pipeline failed. Check Console Output.'
        }

        always {
            echo 'FreshMart pipeline execution finished.'
        }
    }
}
