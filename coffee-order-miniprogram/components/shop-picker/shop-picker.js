Component({
  properties: {
    visible: {
      type: Boolean,
      value: false
    },
    currentId: {
      type: String,
      value: ''
    },
    shops: {
      type: Array,
      value: []
    }
  },

  methods: {
    onSelect(event) {
      const id = event.currentTarget.dataset.id
      this.triggerEvent('select', { id })
    },

    onClose() {
      this.triggerEvent('close')
    },

    onPreventBubble() {}
  }
})
