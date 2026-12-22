targetScope = 'resourceGroup'
param prefix string
param dataLocation string = 'UnitedStates'
resource email 'Microsoft.Communication/emailServices@2023-03-31' = {
  name: '${prefix}-email'
  location: 'global'
  properties: { dataLocation: dataLocation }
}
resource domain 'Microsoft.Communication/emailServices/domains@2023-03-31' = {
  parent: email
  name: 'AzureManagedDomain'
  location: 'global'
  properties: { domainManagement: 'AzureManaged' }
}
resource sender 'Microsoft.Communication/emailServices/domains/senderUsernames@2023-03-31' = {
  parent: domain
  name: 'DoNotReply'
  properties: { username: 'DoNotReply', displayName: 'Life Builder' }
}
resource communication 'Microsoft.Communication/communicationServices@2023-03-31' = {
  name: '${prefix}-communication'
  location: 'global'
  properties: { dataLocation: dataLocation, linkedDomains: [domain.id] }
}
output communicationName string = communication.name
output communicationEndpoint string = 'https://${communication.properties.hostName}'
output emailSenderAddress string = '${sender.properties.username}@${domain.properties.fromSenderDomain}'
