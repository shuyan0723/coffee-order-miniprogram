const store = require('./utils/store')
const cloud = require('./utils/cloud')

App({
  globalData: {
    userInfo: null,
    cloudEnabled: false
  },

  onLaunch() {
    store.init()
    if (cloud.isEnabled()) {
      cloud.init()
      this.globalData.cloudEnabled = true
    }
  },

  onShow() {
    store.init()
  }
})
